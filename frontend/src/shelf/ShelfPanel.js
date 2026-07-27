export class ShelfPanel {
  /**
   * @param {HTMLElement} container
   */
  mount(container) {
    this.container = container
    this.onRetrieve = null
    this.onDelete = null
    this.container.classList.add('library-panel')
    this.container.innerHTML = `
      <div class="library-title">Library</div>
      <div class="library-list" data-library-list></div>
      <div class="library-hint">Store objects here</div>
    `
    this.listEl = this.container.querySelector('[data-library-list]')
  }

  /**
   * @param {object[]} items CapturedObject[]
   * @param {Set<string>} [activeIds] ids currently present in the scene
   */
  render(items, activeIds = new Set()) {
    if (!this.listEl) return
    this.listEl.innerHTML = ''
    for (const item of items) {
      const wrapper = document.createElement('div')
      wrapper.className = 'library-item' + (activeIds.has(item.id) ? ' active' : '')
      wrapper.title = item.name || item.id.slice(0, 8)

      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'library-thumb'
      if (item.thumbnail) {
        const img = document.createElement('img')
        img.src = item.thumbnail
        img.alt = item.name || 'object'
        btn.appendChild(img)
      } else {
        btn.textContent = item.id.slice(0, 6)
      }
      btn.addEventListener('click', () => {
        if (typeof this.onRetrieve === 'function') this.onRetrieve(item.id)
      })

      const del = document.createElement('button')
      del.type = 'button'
      del.className = 'delete-btn'
      del.textContent = '×'
      del.title = 'Remove from library'
      del.addEventListener('click', (e) => {
        e.stopPropagation()
        if (typeof this.onDelete === 'function') this.onDelete(item.id)
      })

      wrapper.appendChild(btn)
      wrapper.appendChild(del)
      this.listEl.appendChild(wrapper)
    }
  }
}
